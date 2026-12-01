// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { Tabs } from 'expo-router';
import { TabBar } from '@/ui';

const TITLES: Record<string, string> = { index: 'TONIGHT', recipes: 'RECIPES', you: 'YOU' };

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <TabBar titles={TITLES} {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: 'TONIGHT' }} />
      <Tabs.Screen name="recipes" options={{ title: 'RECIPES' }} />
      <Tabs.Screen name="you" options={{ title: 'YOU' }} />
    </Tabs>
  );
}
