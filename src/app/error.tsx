"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="m-auto space-y-4 p-6">
    <h1 className="text-2xl font-semibold">This page couldn’t load</h1>
    <button className="underline" onClick={reset}>Try again</button>
  </main>;
}
