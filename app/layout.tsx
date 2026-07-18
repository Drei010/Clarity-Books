import type { Metadata } from "next";
import "./globals.css";
import { ChatBubble } from "../component/chat-bubble";

export const metadata: Metadata = {
  title: "Clarity Books — Receipt & Tax Assistant",
  description: "Turn receipt photos into a reviewable ledger, CSV, and draft quarterly tax estimate.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <ChatBubble />
      </body>
    </html>
  );
}
