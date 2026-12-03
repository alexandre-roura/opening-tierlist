import { Navigate, type RouteObject } from "react-router";
import { App } from "./App";
import { GamePage } from "./game/GamePage";

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Navigate to="/partie" replace /> },
      { path: "partie", element: <GamePage /> },
    ],
  },
];
