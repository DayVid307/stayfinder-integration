import "../shared/mantine.css";
import "./styles.css";
import { MantineProvider } from "@mantine/core";
import { createRoot } from "react-dom/client";
import { theme } from "../shared/theme";
import { App } from "./app";

createRoot(document.querySelector("#root")!).render(
  <MantineProvider theme={theme}>
    <App />
  </MantineProvider>,
);
