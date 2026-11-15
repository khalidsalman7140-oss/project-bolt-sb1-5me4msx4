# Baseer AI

Baseer AI is an Arabic visual assistant for blind and low-vision users. It can capture or upload an image, ask a vision model to describe it, read text, detect objects, and answer questions in Arabic.

The web app includes camera capture, validated image upload, Arabic speech output, browser speech input where supported, history, settings, responsive RTL UI, and PWA metadata.

For real image analysis, configure `VISION_API_KEY` on the server only. The app never stores image binaries. It stores analysis text in Supabase when the configured connection is available.

Copyright © 2026 Khaled Ahmad Masad Salman. All rights reserved.
