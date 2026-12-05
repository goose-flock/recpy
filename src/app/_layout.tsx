// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, Text, View, useColorScheme } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppProvider, ThemeProvider, useAppFonts } from '@goose/ui-native';
import { fontFamily, paper } from '@goose/tokens';
import { SharedText, type SharedItem } from '@/features/add/sharedText';
import { resumeTimers } from '@/features/timers/resume';
import { routes } from '@/features/shared/nav';
import { getSettingsSnapshot, subscribeSettings } from '@/features/shared/settingsStore';
import { DataProvider, bootstrapData, useRepos, type AppData } from './_db';

// A link straight into a recipe or Cook still has Tonight underneath, so Back goes somewhere.
export const unstable_settings = { initialRouteName: '(tabs)' };

void SplashScreen.preventAutoHideAsync().catch(() => {});

/** A shared link or text opens Add; Add does the rest. */
function useSharedIn() {
  const router = useRouter();
  useEffect(() => {
    let live = true;
    const open = (item: SharedItem) => router.push('url' in item ? routes.add({ url: item.url }) : routes.add({ text: item.text }));
    void SharedText.initial().then((item) => live && item && open(item));
    const off = SharedText.onShared(open);
    return () => {
      live = false;
      off();
    };
  }, [router]);
}

/** Timers: settle the ones that ran out and apply card actions tapped while Recpy was closed, at start and on resume. */
function useTimerResume() {
  const repos = useRepos();
  useEffect(() => {
    void resumeTimers(repos);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void resumeTimers(repos);
    });
    return () => sub.remove();
  }, [repos]);
}

/** The one theme provider for every route, following the Look setting (live: a change in You repaints at once). */
function Themed({ children }: { children: ReactNode }) {
  const settings = useSyncExternalStore(subscribeSettings, getSettingsSnapshot);
  return <ThemeProvider mode="theme" look={settings.look}>{children}</ThemeProvider>;
}

function Wiring() {
  useSharedIn();
  useTimerResume();
  return null;
}

/**
 * Root: fonts and the database come up behind the splash. Only when both are ready do screens mount, so every screen
 * can call useRepos() and get a repository, never null. A failed boot says so instead of leaving the splash up forever.
 */
export default function Layout() {
  const [fontsLoaded, fontError] = useAppFonts();
  const [data, setData] = useState<AppData | null>(null);
  const [bootError, setBootError] = useState<Error | null>(null);
  // Behind the screens: black on a dark phone, paper on a light one (Cook paints its own black).
  const ground = useColorScheme() === 'light' ? paper : '#000';

  useEffect(() => {
    let live = true;
    bootstrapData()
      .then((d) => live && setData(d))
      .catch((e) => live && setBootError(e instanceof Error ? e : new Error(String(e))));
    return () => {
      live = false;
    };
  }, []);

  // Fonts failing is survivable (system fonts); the database failing is not.
  const ready = (fontsLoaded || fontError !== null) && (data !== null || bootError !== null);
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync().catch(() => {});
  }, [ready]);
  if (!ready) return null;

  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: '#000', justifyContent: 'center', padding: 24 }}>
        <StatusBar style="light" />
        <Text style={{ color: '#fff', fontSize: 20, fontFamily: fontsLoaded ? fontFamily.wordMedium : undefined }}>
          Recpy could not open its data.
        </Text>
        <Text selectable style={{ color: 'rgba(255,255,255,0.62)', marginTop: 12, fontFamily: fontsLoaded ? fontFamily.wordRegular : undefined }}>
          {bootError?.message ?? 'Unknown error'}
        </Text>
      </View>
    );
  }

  return (
    <AppProvider app="recpy">
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: ground }}>
        <DataProvider value={data}>
          <Wiring />
          {/* One phone-theme provider for every route: components that call useTheme() above their own Screen get the phone's palette, not the kit's dark fallback. */}
          <Themed>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: ground } }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="week" options={{ presentation: 'transparentModal', animation: 'slide_from_bottom', contentStyle: { backgroundColor: 'transparent' } }} />
              <Stack.Screen name="list" />
              <Stack.Screen name="recipe/[id]" />
              <Stack.Screen name="recipe/edit" />
              <Stack.Screen name="add/index" />
              <Stack.Screen name="add/page" />
              <Stack.Screen name="add/file" />
              <Stack.Screen name="app-icon" />
              {/* Cook is always black. Finishing replaces the session; swiping back would reopen a finished one. */}
              <Stack.Screen name="cook/[recipeId]" options={{ contentStyle: { backgroundColor: '#000' } }} />
              <Stack.Screen name="cook/finish" options={{ gestureEnabled: false, contentStyle: { backgroundColor: '#000' } }} />
            </Stack>
          </Themed>
        </DataProvider>
      </GestureHandlerRootView>
    </AppProvider>
  );
}
