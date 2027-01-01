import "./zod-setup.ts";
import { render } from "preact";
import { App } from "./app.tsx";
import { load } from "./store.ts";
import { applyTheme } from "./theme.ts";

applyTheme();
render(<App />, document.getElementById("app")!);
void load();
