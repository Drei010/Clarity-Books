"use client";

import { useEffect, useRef, useState } from "react";
import { faqList, matchResponse } from "../lib/chatbot-responses";

type Message = {
  id: string;
  text: string;
  sender: "user" | "bot";
  timestamp: Date;
};

type ChatPanelProps = {
  onClose: () => void;
};

const GREETING =
  "Hi! I can help you understand tax calculations. Try the suggestion below or type a question.";

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function ChatPanel({ onClose }: ChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "greeting",
      text: GREETING,
      sender: "bot",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isTyping) return;

    const userMessage: Message = {
      id: `user-${Date.now()}`,
      text: trimmed,
      sender: "user",
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");
    setIsTyping(true);

    const faqAnswer = matchResponse(trimmed);
    const isFaq = faqList.some((faq) =>
      faq.keywords.some((keyword) => trimmed.toLowerCase().includes(keyword))
    );

    if (isFaq) {
      setTimeout(() => {
        const botMessage: Message = {
          id: `bot-${Date.now()}`,
          text: faqAnswer,
          sender: "bot",
          timestamp: new Date(),
        };
        setMessages((prev) => [...prev, botMessage]);
        setIsTyping(false);
      }, 400);
      return;
    }

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });

      const data = (await response.json()) as { answer: string; source: string };

      const botMessage: Message = {
        id: `bot-${Date.now()}`,
        text: data.answer,
        sender: "bot",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, botMessage]);
    } catch {
      const botMessage: Message = {
        id: `bot-${Date.now()}`,
        text: "Sorry, I couldn't reach the assistant right now. Please try again later.",
        sender: "bot",
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, botMessage]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      handleSend(input);
    }
    if (e.key === "Escape") {
      onClose();
    }
  };

  const handleChipClick = (question: string) => {
    handleSend(question);
  };

  return (
    <div className="chatPanel" role="dialog" aria-label="Chat assistant">
      <div className="chatHeader">
        <span className="chatHeaderTitle">Clarity Assistant</span>
        <button
          className="chatCloseBtn"
          onClick={onClose}
          aria-label="Close chat"
        >
          ×
        </button>
      </div>

      <div className="chatMessages">
        {messages.map((msg) => (
          <div key={msg.id} className={`chatMessage ${msg.sender}`}>
            <div className="chatMessageText">{msg.text}</div>
            <span className="chatTimestamp">{formatTime(msg.timestamp)}</span>
          </div>
        ))}

        {isTyping && (
          <div className="chatMessage bot">
            <div className="typingIndicator">
              <span className="typingDot" />
              <span className="typingDot" />
              <span className="typingDot" />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {!isTyping && (
        <div className="chatChips">
          {faqList.map((faq) => (
            <button
              key={faq.question}
              className="chatChip"
              onClick={() => handleChipClick(faq.question)}
            >
              {faq.question}
            </button>
          ))}
        </div>
      )}

      <div className="chatInputArea">
        <input
          ref={inputRef}
          className="chatInput"
          type="text"
          placeholder="Ask about tax calculations..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={isTyping}
        />
        <button
          className="chatSendBtn"
          onClick={() => handleSend(input)}
          disabled={!input.trim() || isTyping}
          aria-label="Send message"
        >
          ↑
        </button>
      </div>
    </div>
  );
}
