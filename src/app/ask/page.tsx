"use client";

import { ModulePage } from "@/components/ModulePage";
import { AskChat } from "@/components/ask/AskChat";

/** Ask: questions about your own money, answered from your own data. */
export default function AskPage() {
  return (
    <ModulePage title="Ask" sub="Questions about your own money, answered from your own data.">
      <AskChat />
    </ModulePage>
  );
}
