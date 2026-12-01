// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams } from 'expo-router';
import { ThemeProvider } from '@goose/ui-native';
import { CookScreen } from '@/features/cook/CookScreen';
import type { CookParams } from '@/features/shared/nav';

// Cook: Prep, Step, timer takeover. Always black.
export default function CookRoute() {
  const params = useLocalSearchParams<CookParams>();
  return (
    <ThemeProvider mode="black">
      <CookScreen params={params} />
    </ThemeProvider>
  );
}
