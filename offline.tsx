import { createRoot } from "react-dom/client";
import Workspace from "./components/workspace";
createRoot(document.getElementById("root")!).render(
  <Workspace demo={false} offline />,
);
