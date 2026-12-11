import { Stack } from "expo-router";
import { IN_ROOM_TOOL_ROUTES } from "@/components/staarwardd/in-room-panel";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import { AuthProvider } from "@/src/auth";
import { StartupFilmBoundary } from "@/components/staarwardd/startup-film";
import { AccessBoundary } from "@/components/staarwardd/access-boundary";
import { StaarAudioProvider } from "@/lib/staarwardd/audio-provider";
import { PreferenceMemoryProvider } from "@/lib/staarwardd/preference-memory";
import { HomeSafetyProvider } from "@/lib/staarwardd/home-safety-provider";
import { GuardianActivityProvider } from "@/lib/staarwardd/guardian-activity";
import { GuardianNotifications } from "@/components/staarwardd/guardian-notifications";
import { GuardianContextProvider } from '@/components/staarwardd/guardian-context';
import { GuardianVoiceDock } from "@/components/staarwardd/guardian-voice-dock";
import { DemoTimerBadge, DemoTimerProvider } from "@/lib/staarwardd/demo-timer";

// Preserve native runtime warnings so QA can detect scene, navigation and auth failures.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded, error] = useIconFonts();

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#080B14" }}>
      <SafeAreaProvider>
        <StartupFilmBoundary>
        <AuthProvider>
          <AccessBoundary>
          <PreferenceMemoryProvider>
            <GuardianActivityProvider>
              <HomeSafetyProvider>
                <StaarAudioProvider>
                  <DemoTimerProvider>
                    <StatusBar style="light" />
                    <GuardianContextProvider>
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        animation: "fade",
                        contentStyle: { backgroundColor: "#080B14" },
                      }}
                    >
                      {/* B279: tools open over the live room, not on a separate flat page. */}
                      {IN_ROOM_TOOL_ROUTES.map(name => <Stack.Screen key={name} name={name} options={{ presentation: "transparentModal", animation: "slide_from_bottom", contentStyle: { backgroundColor: "transparent" } }} />)}
                    </Stack>
                    <DemoTimerBadge />
                    <GuardianNotifications />
                    <GuardianVoiceDock />
                    </GuardianContextProvider>
                  </DemoTimerProvider>
                </StaarAudioProvider>
              </HomeSafetyProvider>
            </GuardianActivityProvider>
          </PreferenceMemoryProvider>
          </AccessBoundary>
        </AuthProvider>
        </StartupFilmBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
