const themeKeys: Record<string, string> = {
  background: "background",
  foreground: "text",
  card: "card",
  popover: "popover",
  primary: "primary",
  secondary: "surface",
  "muted-foreground": "muted",
  border: "border",
  input: "input",
  ring: "focus",
  sidebar: "sidebar",
  "chart-1": "chart",
  "chart-2": "chartSecondary",
};

export function mapThemeTokens(vars: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(vars)
      .filter(([key]) => Object.hasOwn(themeKeys, key))
      .map(([key, value]) => [themeKeys[key], value]),
  );
}
