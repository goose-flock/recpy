// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams } from 'expo-router';
import { ThemeProvider } from '@goose/ui-native';
import { FinishScreen } from '@/features/cook/FinishScreen';
import type { FinishParams } from '@/features/shared/nav';

// Finish. Always black.
export default function FinishRoute() {
  const { session } = useLocalSearchParams<FinishParams>();
  return (
    <ThemeProvider mode="black">
      <FinishScreen sessionId={String(session)} />
    </ThemeProvider>
  );
}
