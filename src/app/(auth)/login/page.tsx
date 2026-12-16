import { Auth } from "@/components/auth/auth";

export const metadata = { title: "Sign In" };

export default function LoginPage() {
  return <div className="m-auto w-full max-w-md p-4"><Auth path="sign-in" /></div>;
}
