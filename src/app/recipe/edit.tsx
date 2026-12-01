// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

import { EditScreen } from '@/features/edit/EditScreen';

// Edit (?id= to edit, ?draft=1 for an unsaved import, none for a new recipe).
export default function EditRoute() {
  return <EditScreen />;
}
