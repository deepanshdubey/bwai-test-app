"use client";

import { useState, useEffect, useRef } from "react";
import html2canvas from "html2canvas";

export default function ChatPage() {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "👋 Hi! I'm your BroadwayPass assistant. How can I help you today?",
    },
  ]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const endRef = useRef(null);

  // ----------------------------------------------------------------
  // 🧩 Universal fix for lab() / oklab() colors before screenshot
  // ----------------------------------------------------------------
  function patchModernColors() {
    try {
      document.querySelectorAll("*").forEach((el) => {
        const style = window.getComputedStyle(el);
        const color = style.color || "";
        const bg = style.backgroundColor || "";

        // Replace unsupported lab() / oklab() with safe fallback colors
        if (color.includes("lab(") || color.includes("oklab(")) {
          el.style.color = "#000"; // fallback to black
        }
        if (bg.includes("lab(") || bg.includes("oklab(")) {
          el.style.backgroundColor = "#fff"; // fallback to white
        }
      });
    } catch (err) {
      console.warn("⚠️ Color patch failed:", err);
    }
  }

  // ----------------------------------------------------------------
  // 📸 Periodic screenshot capture & AI analysis
  // ----------------------------------------------------------------
useEffect(() => {
  const interval = setInterval(async () => {
    try {
      patchModernColors();

      const canvas = await html2canvas(document.body, {
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
      });

      const screenshot = canvas.toDataURL("image/png");

      const payload = {
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Analyze this screenshot and suggest helpful next steps for the user.",
              },
              {
                type: "image_url",
                image_url: {
                  url: screenshot, // 👈 fixed here
                },
              },
            ],
          },
        ],
        stream: false,
      };

      const res = await fetch("http://localhost:8080/agent-api/v2/analyze-screenshot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        console.error("Screenshot analysis failed:", res.status);
        return;
      }

      const data = await res.json();
      console.log("📸 Screenshot sent → AI Response:", data);

      if (data?.choices?.[0]?.message?.content) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: "🤖 " + data.choices[0].message.content },
        ]);
      }
    } catch (err) {
      console.error("Screenshot capture or analysis failed:", err);
    }
  }, 20000); // every 20 seconds

  return () => clearInterval(interval);
}, []);

  // ----------------------------------------------------------------
  // 🧭 Auto-scroll chat window
  // ----------------------------------------------------------------
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ----------------------------------------------------------------
  // 💬 Handle manual chat message send
  // ----------------------------------------------------------------
  async function handleSend(e) {
    e.preventDefault();
    if (!input.trim() || isStreaming) return;

    const userMsg = { role: "user", content: input };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsStreaming(true);

    const controller = new AbortController();

    try {
      const response = await fetch(
        "http://localhost:8080/agent-api/v2/chat/completions",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "BroadwayPass-Ai:Latest",
            stream: true,
            messages: [...messages, userMsg],
          }),
          signal: controller.signal,
        }
      );

      if (!response.body) {
        setIsStreaming(false);
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let assistantMessage = { role: "assistant", content: "" };
      setMessages((prev) => [...prev, assistantMessage]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");

        for (const line of lines) {
          if (!line.trim()) continue;
          if (line.startsWith("data: ")) {
            const data = line.replace("data: ", "").trim();

            if (data === "[DONE]") {
              setIsStreaming(false);
              controller.abort();
              return;
            }

            try {
              const parsed = JSON.parse(data);
              const delta = parsed?.choices?.[0]?.delta?.content;
              if (delta) {
                setMessages((prev) => {
                  const updated = [...prev];
                  updated[updated.length - 1].content += delta;
                  return updated;
                });
              }

              // Handle kiosk event (if emitted)
              if (
                parsed.event === "kiosk_event" ||
                parsed?.type === "kiosk_event"
              ) {
                const kioskEvent = parsed.data || parsed;
                console.log("🎯 Kiosk event detected:", kioskEvent);
                alert(`Kiosk Event → ${kioskEvent[0]?.event?.event_name}`);
              }
            } catch (err) {
              console.warn("⚠️ Stream parse error:", err, line);
            }
          }
        }
      }

      setIsStreaming(false);
    } catch (err) {
      console.error("⚠️ Error sending message:", err);
      setIsStreaming(false);
    }
  }

  // ----------------------------------------------------------------
  // 🖥️ Chat UI
  // ----------------------------------------------------------------
  return (
    <main
      className="relative min-h-screen bg-cover bg-center flex flex-col justify-end"
      style={{
        backgroundImage: "url('/bg.png')", // make sure bg.png is in /public
      }}
    >
      {/* Chat container */}
      <div className="relative z-10 w-full max-w-2xl mx-auto mb-6 bg-white/80 backdrop-blur-md shadow-lg rounded-lg flex flex-col overflow-hidden">
        <div
          id="chat-container"
          className="flex-1 overflow-y-auto p-4 max-h-[60vh]"
        >
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`my-2 ${
                msg.role === "user"
                  ? "text-right text-gray-800"
                  : "text-left text-blue-700"
              }`}
            >
              {msg.content}
            </div>
          ))}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSend}
          className="flex gap-2 border-t p-3 bg-white/70"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask something..."
            className="flex-1 border rounded px-3 py-2 focus:outline-none focus:ring focus:ring-blue-300 bg-white/70"
            disabled={isStreaming}
          />
          <button
            type="submit"
            disabled={isStreaming}
            className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
          >
            {isStreaming ? "..." : "Send"}
          </button>
        </form>
      </div>
    </main>
  );
}
