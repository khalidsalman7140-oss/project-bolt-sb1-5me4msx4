import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
const MODEL = "gpt-4o-mini";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function getApiKey(name: string): Promise<string> {
  const envVal = Deno.env.get(name.toUpperCase()) ?? Deno.env.get(name);
  if (envVal) return envVal;
  const { data, error } = await supabase
    .from("vault.decrypted_secrets")
    .select("secret")
    .eq("name", name)
    .maybeSingle();
  if (error || !data) return "";
  return data.secret;
}

const modePrompts: Record<string, string> = {
  scene: "أنت مساعد بصري لشخص كفيف أو ضعيف البصر. صف المشهد الذي تراه في الصورة بدقة ووضوح باللغة العربية. اذكر التفاصيل المهمة: المكان، الأشخاص، الأشياء، الألوان، والموقف العام. اجعل الوصف مفيداً وعملياً.",
  objects: "أنت مساعد بصري. اكتشف وعدّ كل الأشياء الموجودة في الصورة باللغة العربية. لكل شيء، اذكر اسمه وموضعه التقريبي (يمين، يسار، وسط، أمام، خلف). اجعل القائمة منظمة وواضحة.",
  ocr: "أنت مساعد بصري متخصص في قراءة النصوص. اقرأ كل النص الظاهر في الصورة بدقة، سواء كان عربياً أو إنجليزياً أو لغة أخرى. اكتب النص كاملاً كما يظهر، مع الحفاظ على التنسيق والترقيم إن وجد.",
  question: "أنت مساعد بصري ذكي. أجب عن سؤال المستخدم المتعلق بالصورة باللغة العربية بشكل مباشر ومفيد ودقيق.",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const formData = await req.formData();
    const imageFile = formData.get("image") as File | null;
    const mode = (formData.get("mode") as string) || "scene";
    const question = (formData.get("question") as string) || "";

    if (!imageFile) {
      return new Response(
        JSON.stringify({ error: "لم يتم إرسال صورة" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const apiKey = await getApiKey("openai_api_key");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "مفتاح OpenAI غير مُعد" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const arrayBuffer = await imageFile.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += 8192) {
      chunks.push(String.fromCharCode(...bytes.slice(i, i + 8192)));
    }
    const base64 = chunks.join("");
    const dataUrl = `data:${imageFile.type || "image/jpeg"};base64,${base64}`;

    const systemPrompt = modePrompts[mode] || modePrompts.scene;
    const userContent = mode === "question" && question
      ? `${systemPrompt}\n\nسؤال المستخدم: ${question}`
      : systemPrompt;

    const payload = {
      model: MODEL,
      messages: [
        { role: "system", content: userContent },
        {
          role: "user",
          content: [
            { type: "text", text: mode === "question" && question ? question : "حلل هذه الصورة." },
            { type: "image_url", image_url: { url: dataUrl, detail: "auto" } },
          ],
        },
      ],
      max_tokens: 800,
      temperature: 0.3,
    };

    const aiResponse = await fetch(OPENAI_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!aiResponse.ok) {
      const errText = await aiResponse.text();
      console.error("OpenAI error:", aiResponse.status, errText);
      return new Response(
        JSON.stringify({ error: "تعذر الاتصال بخدمة الذكاء الاصطناعي" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const aiData = await aiResponse.json();
    const answer = aiData.choices?.[0]?.message?.content ?? "لم أتمكن من تحليل الصورة.";

    const { error: insertError } = await supabase
      .from("baseer_analyses")
      .insert({
        mode,
        question: question || null,
        answer,
        source: "upload",
      });

    if (insertError) console.error("DB insert error:", insertError.message);

    return new Response(
      JSON.stringify({ answer, confidence: 0.9 }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("Edge function error:", err);
    return new Response(
      JSON.stringify({ error: "حدث خطأ غير متوقع أثناء التحليل" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
