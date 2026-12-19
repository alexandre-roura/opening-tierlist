import { Navigate, type RouteObject } from "react-router";
import { App } from "./App";
import { CriteriaPage } from "./criteria/CriteriaPage";
import { GamePage } from "./game/GamePage";
import { HomePage } from "./home/HomePage";
import { IntroPage } from "./intro/IntroPage";
import { ListPage } from "./list/ListPage";
import { Root } from "./Root";
import { SettingsPage } from "./settings/SettingsPage";
import { ReceivePage } from "./share/ReceivePage";
import { StatsPage } from "./stats/StatsPage";
import { RouteError } from "./ui/RouteError";
import { YouTubeMusicPage } from "./youtubeMusic/YouTubeMusicPage";

export const routes: RouteObject[] = [
  {
    element: <Root />,
    errorElement: <RouteError />,
    children: [
      { path: "/", element: <HomePage /> },
      { path: "/intro", element: <IntroPage /> },
      { path: "/recevoir", element: <ReceivePage /> },
      {
        element: <App />,
        children: [
          { path: "partie", element: <GamePage /> },
          { path: "liste", element: <ListPage /> },
          { path: "stats", element: <StatsPage /> },
          { path: "parametres", element: <SettingsPage /> },
          { path: "criteres", element: <CriteriaPage /> },
          { path: "youtube-music", element: <YouTubeMusicPage /> },
        ],
      },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
];
