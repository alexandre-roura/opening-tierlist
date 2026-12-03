import { Navigate, type RouteObject } from "react-router";
import { App } from "./App";

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Navigate to="/partie" replace /> },
      { path: "partie", element: <h1>Partie</h1> },
    ],
  },
];
