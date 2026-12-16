import { Auth } from "@/components/auth/auth";

export const metadata = { title: "Forgot Password" };

export default function ForgotPasswordPage() {
  return <div className="m-auto w-full max-w-md p-4"><Auth path="forgot-password" /></div>;
}
