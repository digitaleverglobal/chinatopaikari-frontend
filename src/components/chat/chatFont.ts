import { Hind_Siliguri } from "next/font/google";

// Same Bangla face the scratch card pages use. Scoped to the chat widget so the site font is unchanged.
export const chatFont = Hind_Siliguri({
  weight: ["400", "500", "600", "700"],
  subsets: ["bengali", "latin"],
  display: "swap",
  variable: "--font-chat-hind",
});
