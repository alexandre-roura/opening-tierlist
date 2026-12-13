import { Navigate, type RouteObject } from "react-router";
import { App } from "./App";
import { CriteriaPage } from "./criteria/CriteriaPage";
import { GamePage } from "./game/GamePage";
import { HomePage } from "./home/HomePage";
import { IntroPage } from "./intro/IntroPage";
import { ListPage } from "./list/ListPage";
import { Root } from "./Root";
import { SettingsPage } from "./settings/SettingsPage";

export const routes: RouteObject[] = [
  {
    element: <Root />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/intro", element: <IntroPage /> },
      {
        element: <App />,
        children: [
          { path: "partie", element: <GamePage /> },
          { path: "liste", element: <ListPage /> },
          { path: "parametres", element: <SettingsPage /> },
          { path: "criteres", element: <CriteriaPage /> },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
