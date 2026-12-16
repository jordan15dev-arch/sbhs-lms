import { Auth } from "@/components/auth/auth";

export const metadata = { title: "Reset Password" };

export default function ResetPasswordPage() {
  return <div className="m-auto w-full max-w-md p-4"><Auth path="reset-password" /></div>;
}
