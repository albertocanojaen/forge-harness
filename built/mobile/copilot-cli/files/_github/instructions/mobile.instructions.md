---
description: What is different in an app for iPhone and Android
applyTo: "**/mobile/**"
---

# Mobile apps with Expo

- A screen uses the components of React Native, and never tags of HTML.
- Each `TextInput` has an `aria-label`, also when it has a placeholder, because that one goes away with the first letter. Each `Pressable` has a `role`, and a label when it shows only an icon.
- A message about an error has the `role` `alert` and the `aria-live` `polite`. Only Android reads it out then, so on an iPhone also call `AccessibilityInfo.announceForAccessibility`.
- Everybody can read what is in the app, and each `EXPO_PUBLIC_` variable is in it. A service that needs a secret key is called by the API, and the app asks the API.
- The token of a session is kept with `expo-secure-store`, and never in `AsyncStorage`. Keep it small, because an iPhone can refuse more than about 2 KB. Sign out deletes it.
- A phone is often without network. Each request that fails says so on the screen and has a button "Try again", also the one that loads a list. An empty list and a list that could not be loaded look different.
- What a person wrote stays in its field until the API has saved it.
- Phones keep an old version of the app for months. When the API gives an answer that this version does not understand, say that there is a new version, and do not show an empty screen.
- Add a package with `npx expo install NAME`, which takes the version that fits this Expo. When you cannot run it, say that a person has to, and do not guess a version.
