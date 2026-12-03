import { Navigate, type RouteObject } from "react-router";
import { App } from "./App";
import { GamePage } from "./game/GamePage";
import { HomePage } from "./home/HomePage";
import { IntroPage } from "./intro/IntroPage";
import { usePageTitle } from "./ui/usePageTitle";

// Placeholders, replaced by the criteria (Task 8) and settings (Task 9) pages.
function Placeholder({ title }: { title: string }) {
  usePageTitle(title);
  return <h1>{title}</h1>;
}

export const routes: RouteObject[] = [
  { path: "/", element: <HomePage /> },
  { path: "/intro", element: <IntroPage /> },
  {
    element: <App />,
    children: [
      { path: "partie", element: <GamePage /> },
      { path: "parametres", element: <Placeholder title="Paramètres" /> },
      { path: "criteres", element: <Placeholder title="Critères" /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
];
