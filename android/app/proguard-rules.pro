# Brightolio: the app uses org.json and reflection-free Kotlin only, so the defaults are enough.
# Keep line numbers so crash reports in Play Console point at the right place.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Credential Manager loads its Google Play services provider by name.
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }
