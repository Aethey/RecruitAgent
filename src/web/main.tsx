import "./zod-setup.ts";
import { render } from "preact";
import { App } from "./app.tsx";
import { load } from "./store.ts";

render(<App />, document.getElementById("app")!);
void load();
