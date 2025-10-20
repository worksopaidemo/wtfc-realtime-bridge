import http from "http";
import { WebSocketServer } from "ws";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENAI_MODEL = process.env.OPENAI_REALTIME_MODEL || "gpt-4o-realtime-preview-2024-12-17";

// Basic health check (you can test later at https://your-url.onrender.com)
const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("WTFC realtime bridge is running!");
});

// Create a WebSocket server to handle Twilio audio streams
const wss = new WebSocketServer({ noServer: true });

// Upgrade HTTP connections to WebSocket when Twilio calls /twilio
server.on("upgrade", (req, socket, head) => {
  if (!req.url.startsWith("/twilio")) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

// When Twilio connects
wss.on("connection", async (twilioWS) => {
  console.log("📞 Twilio connected");

  // Connect to OpenAI Realtime API
  const OpenAIWS = new (await import("ws")).default(
    `wss://api.openai.com/v1/realtime?model=${encodeURIComponent(OPENAI_MODEL)}`,
    {
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "OpenAI-Beta": "realtime=v1"
      }
    }
  );

  // Configure the OpenAI session (what it should sound like / behave like)
  OpenAIWS.on("open", () => {
    console.log("🔊 Connected to OpenAI Realtime");
    const sessionUpdate = {
      type: "session.update",
      session: {
        voice: "alloy", // later we can switch to a UK voice
        instructions:
          "You are the Worksop Town FC Events Assistant. Speak in a friendly British tone. " +
          "Always capture date, time, headcount, event type, catering needs, and contact info. " +
          "Be concise and cheerful."
      }
    };
    OpenAIWS.send(JSON.stringify(sessionUpdate));
  });

  // Forward messages from Twilio → OpenAI
  twilioWS.on("message", (msg) => {
    if (OpenAIWS.readyState === 1) OpenAIWS.send(msg);
  });

  // Forward messages from OpenAI → Twilio
  OpenAIWS.on("message", (msg) => {
    if (twilioWS.readyState === 1) twilioWS.send(msg);
  });

  // Handle disconnects
  const closeBoth = () => {
    console.log("❌ One side disconnected");
    try { twilioWS.close(); } catch {}
    try { OpenAIWS.close(); } catch {}
  };

  twilioWS.on("close", closeBoth);
  OpenAIWS.on("close", closeBoth);
  twilioWS.on("error", closeBoth);
  OpenAIWS.on("error", closeBoth);
});

// Start the local server
const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  console.log(`✅ Realtime bridge listening on port ${PORT}`);
});
