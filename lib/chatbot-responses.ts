export type FaqItem = {
  question: string;
  keywords: string[];
  answer: string;
};

export const faqList: FaqItem[] = [
  {
    question: "How is the percentage tax calculated?",
    keywords: [
      "percentage tax",
      "percent tax",
      "tax calculated",
      "tax calculation",
      "how is tax",
      "calculate tax",
      "tax rate",
      "gross sales tax",
      "3%",
      "3 percent",
    ],
    answer:
      "The percentage tax is calculated by multiplying your total gross sales by the configured tax rate. " +
      "By default, the rate is 3% (the standard Philippine percentage tax for small businesses). " +
      "Formula: Gross Sales × Rate% = Tax Due. " +
      "For example, if your gross sales are ₱100,000 and the rate is 3%, your estimated tax due is ₱3,000. " +
      "You can change the rate in the Tax Estimate step under 'Calculation rate'.",
  },
];

const FALLBACK_RESPONSE =
  "I can only help with tax estimates right now. Try asking about percentage tax calculation.";

export function matchResponse(input: string): string {
  const normalized = input.toLowerCase().trim();

  for (const faq of faqList) {
    const hasMatch = faq.keywords.some((keyword) => normalized.includes(keyword));
    if (hasMatch) {
      return faq.answer;
    }
  }

  return FALLBACK_RESPONSE;
}
