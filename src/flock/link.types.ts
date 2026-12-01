// SPDX-License-Identifier: AGPL-3.0-only
// Additional permission: see ADDITIONAL-PERMISSION.md

export type PantriSend = 'delivered' | 'not_installed' | 'rejected'

export interface PantriLink {
  installed(): Promise<boolean>
  send(json: string): Promise<PantriSend>
}
