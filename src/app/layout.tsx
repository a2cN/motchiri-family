import type { Metadata, Viewport } from "next";
import { Zen_Maru_Gothic } from "next/font/google";
import { ServiceWorker } from "@/components/pwa/service-worker";
import { AuthGate } from "@/components/auth/auth-gate";
import { StockProvider } from "@/components/stock/stock-provider";
import { startupImages } from "@/pwa/startup-images";
import "./globals.css";

// Web フォントはビルドのときに取り込む(30_architecture.md D-16)。変数名は tokens.css の --font-sans が読む。
const zenMaruGothic = Zen_Maru_Gothic({
  weight: ["400", "500", "700"],
  variable: "--font-zen-maru-gothic",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: {
    default: "もっちりファミリー",
    template: "%s | もっちりファミリー",
  },
  // ホーム画面から枠なしで起動する(iOS)。状態バーは正典(OD-stock-uiux-22 A)の 'default'。
  // 起動時の画面は機種の大きさごとの画像(OD-stock-uiux-24 A、30_architecture.md D-18)。
  appleWebApp: {
    capable: true,
    title: "もっちりファミリー",
    statusBarStyle: "default",
    startupImage: startupImages.map(({ url, media }) => ({ url, media })),
  },
};

// viewportFit: "cover" で、上側の安全域(env(safe-area-inset-top))の値を必ず受け取る。状態バーは default のまま(OD-stock-uiux-22 A)。
// 上端に接する要素は pt-safe-top で下げ、状態バーの裏には背景色の固定の帯を置く(stock-feedback、ADR 0013 の提案)。
export const viewport: Viewport = {
  colorScheme: "light",
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja" className={zenMaruGothic.variable}>
      <body className="flex min-h-dvh flex-col font-sans">
        {/* 状態バーの裏の帯。スクロールした本文が状態バーの文字の下を通らない。z-40: 本文・サイドバー・下の帯(z なし)より上、sonner(z-index 999999999)より下 */}
        <div aria-hidden="true" data-safe-top-strip="" className="pointer-events-none fixed inset-x-0 top-0 z-40 h-(--safe-top) bg-background" />
        <ServiceWorker />
        {/* 倉庫の store と通知。倉庫の画面と、トップから入るときの待ちだけで働く */}
        <AuthGate>
          <StockProvider>{children}</StockProvider>
        </AuthGate>
      </body>
    </html>
  );
}
