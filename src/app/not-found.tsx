import Link from "next/link";

export const metadata = { title: "Page Not Found" };

export default function NotFound() {
  return <main className="m-auto space-y-4 p-6">
    <h1 className="text-2xl font-semibold">Page not found</h1>
    <Link className="underline" href="/">Return home</Link>
  </main>;
}
