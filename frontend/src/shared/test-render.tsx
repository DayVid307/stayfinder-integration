import { MantineProvider } from "@mantine/core";
import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach } from "vitest";

afterEach(cleanup);

/** Renders with the theme. `env="test"` turns off animations, which the test browser can't run. */
export function renderWithTheme(content: ReactNode) {
  return render(<MantineProvider env="test">{content}</MantineProvider>);
}
