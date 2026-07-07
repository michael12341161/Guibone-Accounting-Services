import React, { Suspense } from "react";
import { Toaster } from "react-hot-toast";
import { RouterProvider } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import BusinessPermitExpiryAlertObserver from "./components/notification/BusinessPermitExpiryAlertObserver";
import DeadlineAlertObserver from "./components/notification/DeadlineAlertObserver";
import { RouteLoadingPanel } from "./components/layout/route_loading_panel";
import ModulePermissionGrantAlertObserver from "./components/notification/ModulePermissionGrantAlertObserver";
import ModulePermissionRevokeAlertObserver from "./components/notification/ModulePermissionRevokeAlertObserver";
import { ModulePermissionsProvider } from "./context/ModulePermissionsContext";
import { NotificationProvider } from "./context/NotificationContext";
import { ThemeProvider } from "./context/ThemeContext";
import router from "./routes/AppRoutes";
import { APP_TOASTER_PROPS } from "./utils/feedback";

function AppWithAuth() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ModulePermissionsProvider>
          <NotificationProvider>
            <BusinessPermitExpiryAlertObserver />
            <DeadlineAlertObserver />
            <ModulePermissionGrantAlertObserver />
            <ModulePermissionRevokeAlertObserver />
            <Suspense
              fallback={
                <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
                  <RouteLoadingPanel />
                </div>
              }
            >
              <RouterProvider router={router} />
            </Suspense>
            <Toaster {...APP_TOASTER_PROPS} />
          </NotificationProvider>
        </ModulePermissionsProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default function App() {
  return <AppWithAuth />;
}
