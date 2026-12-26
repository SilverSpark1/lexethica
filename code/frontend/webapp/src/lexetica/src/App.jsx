import { useState, useRef, useEffect } from "react";

const SYSTEM_PROMPT = `You are an expert Indian legal judge with deep knowledge of IPC, CrPC, and constitutional law. Analyze the case carefully and deliver a reasoned verdict.`;

function buildPrompt(caseText) {
  // Truncate to first 1500 words approximately
  const words = caseText.trim().split(/\s+/);
  const truncated = words.slice(0, 800).join(" ");

  return `<s>[INST] <<SYS>>
${SYSTEM_PROMPT}
<</SYS>>

### Legal Case:
${truncated}

### Task:
Based on the legal case above:
1. Identify the final legal determination made by the court
2. Was the appeal or petition ultimately allowed or dismissed?
3. Cite relevant IPC/CrPC sections if applicable
4. Deliver your verdict with full justification
5. Output the final label: 1 (accepted/allowed) or 0 (rejected/dismissed)

[/INST]

### Legal Analysis and Verdict:`;
}

function VerdictBadge({ text }) {
  const isAccepted = text?.includes("ACCEPTED") || text?.includes("Label: 1");
  const isRejected = text?.includes("REJECTED") || text?.includes("Label: 0");

  if (!isAccepted && !isRejected) return null;

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "8px",
        padding: "10px 20px",
        borderRadius: "999px",
        fontWeight: "600",
        fontSize: "15px",
        marginBottom: "16px",
        background: isAccepted ? "#e8f5e9" : "#ffebee",
        color: isAccepted ? "#2e7d32" : "#c62828",
        border: `2px solid ${isAccepted ? "#a5d6a7" : "#ef9a9a"}`,
      }}
    >
      <span style={{ fontSize: "20px" }}>
        {isAccepted ? "✅" : "❌"}
      </span>
      {isAccepted ? "Case ACCEPTED — Merit found" : "Case REJECTED — No merit"}
    </div>
  );
}

function Message({ role, content, streaming }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: role === "user" ? "row-reverse" : "row",
        gap: "12px",
        marginBottom: "24px",
        alignItems: "flex-start",
      }}
    >
      {/* Avatar */}
      <div
        style={{
          width: "36px",
          height: "36px",
          borderRadius: "50%",
          background: role === "user" ? "#1565c0" : "#4a148c",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "white",
          fontSize: "14px",
          fontWeight: "bold",
          flexShrink: 0,
        }}
      >
        {role === "user" ? "U" : "⚖"}
      </div>

      {/* Bubble */}
      <div
        style={{
          maxWidth: "75%",
          background: role === "user" ? "#e3f2fd" : "#f3e5f5",
          borderRadius: role === "user"
            ? "18px 4px 18px 18px"
            : "4px 18px 18px 18px",
          padding: "14px 18px",
          boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
        }}
      >
        {role === "assistant" && <VerdictBadge text={content} />}
        <p
          style={{
            margin: 0,
            fontSize: "14px",
            lineHeight: "1.7",
            color: "#212121",
            whiteSpace: "pre-wrap",
          }}
        >
          {content}
          {streaming && (
            <span
              style={{
                display: "inline-block",
                width: "8px",
                height: "16px",
                background: "#7b1fa2",
                marginLeft: "2px",
                borderRadius: "2px",
                animation: "blink 1s infinite",
              }}
            />
          )}
        </p>
      </div>
    </div>
  );
}

export default function App() {
  const [messages, setMessages]     = useState([]);
  const [input, setInput]           = useState("");
  const [loading, setLoading]       = useState(false);
  const [streaming, setStreaming]   = useState(false);
  const [error, setError]           = useState("");
  const [modelStatus, setModelStatus] = useState("checking");
  const bottomRef                   = useRef(null);
  const textareaRef                 = useRef(null);

  // Check if Ollama is running
  useEffect(() => {
    fetch("http://localhost:11434/api/tags")
      .then(r => r.json())
      .then(data => {
        const hasModel = data.models?.some(m => m.name.includes("lexetica"));
        setModelStatus(hasModel ? "ready" : "no-model");
      })
      .catch(() => setModelStatus("offline"));
  }, []);

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendMessage() {
    if (!input.trim() || loading) return;

    const userText = input.trim();
    setInput("");
    setError("");

    setMessages(prev => [...prev, { role: "user", content: userText }]);
    setMessages(prev => [...prev, { role: "assistant", content: "" }]);
    setLoading(true);
    setStreaming(true);

    try {
      const prompt = buildPrompt(userText);
      const response = await fetch("http://localhost:11434/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "lexetica",
          prompt: buildPrompt(userText),
          stream: true,
          options: {
            temperature: 0.1,
            top_p: 0.9,
            num_predict: 512,
          }
        }),
      });

      if (!response.ok) throw new Error("Model request failed");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split("\n").filter(Boolean);

        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            if (data.response) {
              fullText += data.response;
              setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                  role: "assistant",
                  content: fullText,
                };
                return updated;
              });
            }
          } catch {}
        }
      }
    } catch (err) {
      setError("Could not connect to the model. Make sure Ollama is running.");
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
      setStreaming(false);
    }
  }

  function handleKeyDown(e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  function clearChat() {
    setMessages([]);
    setError("");
  }

  const statusColors = {
    ready:     { bg: "#e8f5e9", text: "#2e7d32", dot: "#4caf50" },
    checking:  { bg: "#fff8e1", text: "#f57f17", dot: "#ffc107" },
    "no-model":{ bg: "#fff3e0", text: "#e65100", dot: "#ff9800" },
    offline:   { bg: "#ffebee", text: "#c62828", dot: "#f44336" },
  };
  const statusLabels = {
    ready:      "Model ready",
    checking:   "Checking model...",
    "no-model": "Model not found — run: ollama create lexetica",
    offline:    "Ollama offline — run: ollama serve",
  };
  const sc = statusColors[modelStatus];

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(135deg, #1a237e 0%, #4a148c 100%)",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      padding: "24px 16px",
      fontFamily: "'Segoe UI', system-ui, sans-serif",
    }}>
      <style>{`
        @keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }
        textarea:focus { outline: none; border-color: #7b1fa2 !important; }
        textarea { resize: none; }
        ::-webkit-scrollbar { width: 6px; }
        ::-webkit-scrollbar-track { background: #f1f1f1; }
        ::-webkit-scrollbar-thumb { background: #9c27b0; border-radius: 3px; }
      `}</style>

      {/* Header */}
      <div style={{ textAlign: "center", marginBottom: "24px" }}>
        <div style={{ fontSize: "40px", marginBottom: "8px" }}>⚖️</div>
        <h1 style={{
          color: "white", margin: 0,
          fontSize: "28px", fontWeight: "700",
          letterSpacing: "-0.5px",
        }}>
          Indian Legal Case Predictor
        </h1>
        <p style={{ color: "rgba(255,255,255,0.7)", margin: "8px 0 0", fontSize: "14px" }}>
          Powered by INLegalLlama — Mistral 7B fine-tuned on Indian legal judgments
        </p>
      </div>

      {/* Main card */}
      <div style={{
        width: "100%", maxWidth: "820px",
        background: "white",
        borderRadius: "20px",
        boxShadow: "0 20px 60px rgba(0,0,0,0.3)",
        display: "flex", flexDirection: "column",
        height: "75vh", overflow: "hidden",
      }}>

        {/* Top bar */}
        <div style={{
          padding: "14px 20px",
          borderBottom: "1px solid #e0e0e0",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          background: "#fafafa",
          borderRadius: "20px 20px 0 0",
        }}>
          {/* Status */}
          <div style={{
            display: "flex", alignItems: "center", gap: "8px",
            background: sc.bg, borderRadius: "999px",
            padding: "6px 14px", fontSize: "12px",
            color: sc.text, fontWeight: "600",
          }}>
            <div style={{
              width: "8px", height: "8px",
              borderRadius: "50%", background: sc.dot,
            }} />
            {statusLabels[modelStatus]}
          </div>

          {/* Clear button */}
          {messages.length > 0 && (
            <button
              onClick={clearChat}
              style={{
                background: "none", border: "1px solid #e0e0e0",
                borderRadius: "8px", padding: "6px 14px",
                fontSize: "12px", cursor: "pointer",
                color: "#757575",
              }}
            >
              Clear chat
            </button>
          )}
        </div>

        {/* Messages area */}
        <div style={{
          flex: 1, overflowY: "auto",
          padding: "24px 20px",
          background: "#fefefe",
        }}>
          {messages.length === 0 && (
            <div style={{ textAlign: "center", padding: "48px 24px" }}>
              <div style={{ fontSize: "48px", marginBottom: "16px" }}>⚖️</div>
              <h2 style={{ color: "#4a148c", margin: "0 0 8px" }}>
                Legal Case Prediction
              </h2>
              <p style={{ color: "#757575", margin: "0 0 32px", fontSize: "14px" }}>
                Describe your legal case below. The model will analyze it and predict
                whether the case would be accepted or rejected in court.
              </p>

              {/* Example prompts */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {[
                  "A landlord has not returned the security deposit of ₹50,000 after 6 months of vacating the property despite multiple requests.",
                  "An employee was terminated without notice and the company refuses to pay dues amounting to ₹2 lakhs.",
                  "A consumer purchased a refrigerator that stopped working within 3 months. The company refuses to honor the warranty.",
                ].map((ex, i) => (
                  <button
                    key={i}
                    onClick={() => setInput(ex)}
                    style={{
                      background: "#f3e5f5",
                      border: "1px solid #ce93d8",
                      borderRadius: "12px",
                      padding: "12px 16px",
                      fontSize: "13px",
                      color: "#4a148c",
                      cursor: "pointer",
                      textAlign: "left",
                      lineHeight: "1.5",
                    }}
                  >
                    💬 {ex}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <Message
              key={i}
              role={msg.role}
              content={msg.content}
              streaming={streaming && i === messages.length - 1 && msg.role === "assistant"}
            />
          ))}

          {error && (
            <div style={{
              background: "#ffebee", border: "1px solid #ef9a9a",
              borderRadius: "12px", padding: "12px 16px",
              color: "#c62828", fontSize: "13px", marginBottom: "16px",
            }}>
              ⚠️ {error}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Input area */}
        <div style={{
          padding: "16px 20px",
          borderTop: "1px solid #e0e0e0",
          background: "#fafafa",
          borderRadius: "0 0 20px 20px",
        }}>
          <div style={{
            display: "flex", gap: "12px", alignItems: "flex-end",
          }}>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Describe your legal case in detail... (Press Enter to send, Shift+Enter for new line)"
              rows={3}
              disabled={loading || modelStatus !== "ready"}
              style={{
                flex: 1,
                padding: "12px 16px",
                borderRadius: "12px",
                border: "1.5px solid #e0e0e0",
                fontSize: "14px",
                lineHeight: "1.6",
                color: "#212121",
                background: loading ? "#f5f5f5" : "white",
                transition: "border-color 0.2s",
                fontFamily: "inherit",
              }}
            />
            <button
              onClick={sendMessage}
              disabled={loading || !input.trim() || modelStatus !== "ready"}
              style={{
                width: "48px", height: "48px",
                borderRadius: "12px",
                background: loading || !input.trim() || modelStatus !== "ready"
                  ? "#e0e0e0"
                  : "linear-gradient(135deg, #7b1fa2, #1565c0)",
                border: "none",
                cursor: loading || !input.trim() || modelStatus !== "ready"
                  ? "not-allowed"
                  : "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "20px",
                flexShrink: 0,
                transition: "all 0.2s",
                boxShadow: loading ? "none" : "0 4px 12px rgba(123,31,162,0.3)",
              }}
            >
              {loading ? "⏳" : "➤"}
            </button>
          </div>
          <p style={{
            margin: "8px 0 0", fontSize: "11px",
            color: "#9e9e9e", textAlign: "center",
          }}>
            This tool is for informational purposes only and does not constitute legal advice.
          </p>
        </div>
      </div>
    </div>
  );
}