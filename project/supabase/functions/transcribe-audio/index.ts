import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey",
};

const UPLOAD_URL = "https://api.assemblyai.com/v2/upload";
const TRANSCRIPT_URL = "https://api.assemblyai.com/v2/transcript";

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const formData = await req.formData();
    const audioFile = formData.get("audio") as File | null;

    if (!audioFile) {
      return new Response(
        JSON.stringify({ error: "لم يتم إرسال ملف صوتي" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const apiKey = await getApiKey("assemblyai_api_key");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ error: "مفتاح AssemblyAI غير مُعد" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const audioBuffer = await audioFile.arrayBuffer();

    const uploadResponse = await fetch(UPLOAD_URL, {
      method: "POST",
      headers: { "Authorization": apiKey },
      body: audioBuffer,
    });

    if (!uploadResponse.ok) {
      console.error("AssemblyAI upload error:", uploadResponse.status);
      return new Response(
        JSON.stringify({ error: "تعذر رفع الملف الصوتي" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const uploadData = await uploadResponse.json();
    const audioUrl = uploadData.upload_url;

    const transcriptResponse = await fetch(TRANSCRIPT_URL, {
      method: "POST",
      headers: {
        "Authorization": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ audio_url: audioUrl, language_code: "ar" }),
    });

    if (!transcriptResponse.ok) {
      console.error("AssemblyAI transcript error:", transcriptResponse.status);
      return new Response(
        JSON.stringify({ error: "تعذر بدء التفريغ الصوتي" }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const transcriptData = await transcriptResponse.json();
    const transcriptId = transcriptData.id;

    let transcriptText = "";
    for (let i = 0; i < 30; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const pollResponse = await fetch(`${TRANSCRIPT_URL}/${transcriptId}`, {
        headers: { "Authorization": apiKey },
      });
      const pollData = await pollResponse.json();

      if (pollData.status === "completed") {
        transcriptText = pollData.text || "";
        break;
      }
      if (pollData.status === "error") {
        return new Response(
          JSON.stringify({ error: "فشل التفريغ الصوتي" }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    if (!transcriptText) {
      return new Response(
        JSON.stringify({ error: "انتهت المهلة دون الحصول على نتيجة" }),
        { status: 504, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ text: transcriptText }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("Transcribe error:", err);
    return new Response(
      JSON.stringify({ error: "حدث خطأ غير متوقع أثناء التفريغ الصوتي" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
