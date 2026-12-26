import "@fontsource-variable/noto-sans-kr";
import "./style.css";
import "./private.css";
export const metadata = {
  title: "공부결 · 나의 학습 다이어리",
  description: "계획부터 회고까지, 한 주의 공부를 기록합니다.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
