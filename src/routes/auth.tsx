import { createFileRoute, redirect } from "@tanstack/react-router";

// Keep the former login URL working for tabs already open there.
export const Route = createFileRoute("/auth")({
  beforeLoad: () => { throw redirect({ to: "/", replace: true }); },
  head: () => ({ meta: [
    { title: "Maimai 评测运营 Demo" },
    { name: "description", content: "无需登录的 Maimai 评测运营工作台演示。" },
    { property: "og:title", content: "Maimai 评测运营 Demo" },
    { property: "og:description", content: "无需登录的 Maimai 评测运营工作台演示。" },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
});