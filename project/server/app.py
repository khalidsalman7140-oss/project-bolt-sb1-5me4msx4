import base64
import os
from pathlib import Path
from typing import Annotated

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent
app = FastAPI(title='Baseer AI API', version='1.0.0')
app.add_middleware(CORSMiddleware, allow_origins=os.getenv('ALLOWED_ORIGINS', '*').split(','), allow_methods=['POST', 'GET'], allow_headers=['*'])

MAX_IMAGE_BYTES = 10 * 1024 * 1024
PROMPTS = {
    'scene': 'صف المشهد بالعربية بوضوح وباختصار، اذكر الأشياء المهمة ومواقعها النسبية، ولا تقدم أي ضمانات للسلامة.',
    'objects': 'اكتشف الأشياء الظاهرة بالعربية، مع ذكر مواقعها التقريبية داخل الصورة.',
    'ocr': 'اقرأ النص الظاهر في الصورة كما هو، مع الحفاظ على العربية والإنجليزية وترتيب الأسطر قدر الإمكان.',
    'question': 'أجب عن سؤال المستخدم بالعربية اعتمادًا على الصورة فقط. إن لم تكن متأكدًا فاذكر ذلك بوضوح.',
}

@app.get('/api/health')
def health() -> dict[str, str]:
    return {'status': 'ok', 'service': 'baseer-ai'}

@app.post('/api/analyze')
async def analyze(image: Annotated[UploadFile, File(...)], mode: Annotated[str, Form(...)], question: Annotated[str, Form('')]) -> dict[str, str]:
    if mode not in PROMPTS:
        raise HTTPException(status_code=400, detail='نوع التحليل غير صالح')
    if not image.content_type or not image.content_type.startswith('image/'):
        raise HTTPException(status_code=415, detail='الملف ليس صورة صالحة')
    data = await image.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail='حجم الصورة أكبر من 10 ميجابايت')
    api_key = os.getenv('VISION_API_KEY') or os.getenv('OPENAI_API_KEY')
    if not api_key:
        raise HTTPException(status_code=503, detail='محرك الرؤية غير مفعّل بعد')
    endpoint = os.getenv('VISION_API_URL', 'https://api.openai.com/v1/chat/completions')
    model = os.getenv('VISION_MODEL', 'gpt-4o-mini')
    encoded = base64.b64encode(data).decode('ascii')
    user_prompt = PROMPTS[mode] + (f'\nسؤال المستخدم: {question}' if question.strip() else '')
    payload = {'model': model, 'temperature': 0.2, 'max_tokens': 700, 'messages': [{'role': 'system', 'content': 'أنت بصير، مساعد بصري عربي. كن دقيقًا ومباشرًا ولا تدّع رؤية ما لا يظهر.'}, {'role': 'user', 'content': [{'type': 'text', 'text': user_prompt}, {'type': 'image_url', 'image_url': {'url': f'data:{image.content_type};base64,{encoded}'}}]}]}
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(endpoint, headers={'Authorization': f'Bearer {api_key}', 'Content-Type': 'application/json'}, json=payload)
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail='تعذر الحصول على نتيجة من محرك الرؤية')
    body = response.json()
    try:
        answer = body['choices'][0]['message']['content']
    except (KeyError, IndexError, TypeError) as exc:
        raise HTTPException(status_code=502, detail='استجابة محرك الرؤية غير صالحة') from exc
    return {'answer': answer}

if (ROOT / 'dist').exists():
    app.mount('/assets', StaticFiles(directory=ROOT / 'dist/assets'), name='assets')

@app.get('/{path:path}')
def serve_app(path: str) -> FileResponse:
    requested = ROOT / 'dist' / path
    if requested.is_file() and ROOT / 'dist' in requested.parents:
        return FileResponse(requested)
    index = ROOT / 'dist' / 'index.html'
    if index.exists():
        return FileResponse(index)
    raise HTTPException(status_code=404, detail='واجهة التطبيق غير مبنية')
