import home from "./site/index.html";
import resume from "./site/resume.html";

const server = Bun.serve({
  hostname: "127.0.0.1",
  routes: {
    "/": home,
    "/index.html": home,
    "/resume.html": resume,
    "/portrait-light.gz": () => new Response(Bun.file("site/portrait-light.gz")),
    "/portrait-dark.gz": () => new Response(Bun.file("site/portrait-dark.gz")),
  },
  development: { hmr: true },
});

console.log(server.url.href);
