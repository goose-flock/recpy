// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { Screen } from '@goose/ui-native';
import { PageWebView } from '@/features/add/PageWebView';
import { pageHandoff } from '@/features/add/pageHandoff';
import { routes, type PageParams } from '@/features/shared/nav';
import { TopBar } from '@/features/recipes/parts';

// Open the page (WebView). The page it reads goes back to Add, which shows the preview.
export default function PageRoute() {
  const params = useLocalSearchParams<PageParams>();
  const router = useRouter();
  const url = String(params.url ?? '');
  const back = () => (router.canGoBack() ? router.back() : router.replace(routes.add({ url })));
  return (
    <Screen scroll={false} style={{ paddingHorizontal: 0 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <TopBar back="Add" onBack={back} />
      </View>
      <PageWebView
        url={url}
        onHtml={(html, finalUrl) => {
          pageHandoff.set({ url, html, finalUrl });
          if (router.canGoBack()) router.back();
          else router.replace(routes.add({ url }));
        }}
      />
    </Screen>
  );
}
