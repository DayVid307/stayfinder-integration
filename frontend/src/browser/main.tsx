import "./mantine.css";
import "./styles.css";
import { MantineProvider } from "@mantine/core";
import { createRoot } from "react-dom/client";
import { App } from "./app";

createRoot(document.querySelector("#root")!).render(
  <MantineProvider theme={{ primaryColor: "indigo", defaultRadius: "md" }}>
    <App />
  </MantineProvider>,
);
