// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { Pressable, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@goose/ui-native';
import { WeekScreen } from '@/features/week/WeekScreen';
import { useGoBack } from '@/features/recipes/parts';
import { routes } from '@/features/shared/nav';

// Week sheet: a raised sheet over Tonight, whose header stays visible above it.
// The route is a transparent modal; tapping the strip above the sheet closes it.
export default function WeekRoute() {
  const insets = useSafeAreaInsets();
  const { palette } = useTheme();
  const close = useGoBack(routes.tonight());
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Close the week" onPress={close} style={{ height: insets.top + 96 }} />
      <View style={{ flex: 1, backgroundColor: palette.sheet, borderTopWidth: 1, borderTopColor: palette.hair }}>
        {/* the sheet starts below the status bar, so the screen inside adds no top inset of its own */}
        <SafeAreaInsetsContext.Provider value={{ ...insets, top: 0 }}>
          <WeekScreen />
        </SafeAreaInsetsContext.Provider>
      </View>
    </View>
  );
}
