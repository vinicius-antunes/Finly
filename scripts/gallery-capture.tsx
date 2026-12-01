import { createRoot } from "react-dom/client";
import { Boundary, Demo, Surface } from "../src/Demo";
import { Button } from "../src/components/ui/button";
import { Input } from "../src/components/ui/input";
import { Card } from "../src/components/ui/card";
import { initialDesigns } from "../src/model";
import { mapThemeTokens } from "../src/gallery/theme";
import catalog from "../src/data/catalog.json";
import "@fontsource-variable/plus-jakarta-sans";
import "../src/styles.css";
import "./gallery-capture.css";

const id = new URLSearchParams(location.search).get("id");
const item = catalog.find((entry) => entry.id === id);
const root = createRoot(document.getElementById("capture-root")!);

if (item?.component) {
  const design = initialDesigns[0];
  root.render(
    <div className="capture-stage" data-capture-id={item.id}>
      <Surface design={design}>
        <Boundary>
          <Demo component={item.component} tokens={design.tokens} />
        </Boundary>
      </Surface>
    </div>,
  );
} else if (
  item?.source === "tweakcn" &&
  item.cssVars?.dark &&
  item.cssVars?.light
) {
  root.render(
    <div className="capture-themes" data-capture-id={item.id}>
      {(["light", "dark"] as const).map((mode) => {
        const vars = item.cssVars![mode];
        const design = {
          ...initialDesigns[0],
          tokens: {
            ...initialDesigns[0].tokens,
            ...mapThemeTokens(vars),
            title: vars.foreground,
            radius: parseFloat(item.cssVars?.theme?.radius ?? "0.5") * 16,
          },
        };
        return (
          <Surface key={mode} design={design} className="capture-theme">
            <p>{mode === "light" ? "Claro" : "Escuro"}</p>
            <h2>{item.name}</h2>
            <Card>
              <p>Superfícies e contraste</p>
              <Input
                aria-label="Campo de exemplo"
                placeholder="Campo de exemplo"
              />
              <Button
                type="button"
                style={{ color: vars["primary-foreground"] }}
              >
                Ação principal
              </Button>
            </Card>
            <div className="capture-swatches" aria-hidden="true">
              {["primary", "secondary", "accent", "chart-1", "chart-2"].map(
                (token) => (
                  <span key={token} style={{ background: vars[token] }} />
                ),
              )}
            </div>
          </Surface>
        );
      })}
    </div>,
  );
}
