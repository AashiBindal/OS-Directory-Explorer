import localFont from "next/font/local";

export const sans = localFont({
  src: "./fonts/saira-variable.woff2",
  variable: "--nx-sans",
  weight: "100 900",
  declarations: [{ prop: "font-stretch", value: "50% 125%" }],
  display: "swap",
});

export const mono = localFont({ src: "./fonts/jetbrains-mono-variable.woff2", variable: "--nx-mono", weight: "100 800", display: "swap" });
