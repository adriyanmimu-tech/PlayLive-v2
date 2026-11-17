# Keep source file and line numbers for readable stack traces
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep MainActivity and all data models intact while allowing R8 to strip unused auth/library classes
-keep class com.example.MainActivity { *; }
-keep class com.example.data.model.** { *; }
-keep class com.example.data.cloud.** { *; }
-dontwarn com.example.**

# Media3 / ExoPlayer constructors loaded via reflection
-keepclassmembers class androidx.media3.** {
    <init>(...);
}
-dontwarn androidx.media3.**

# OkHttp & Okio platform warnings
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn javax.annotation.**
-dontwarn org.conscrypt.**
-dontwarn org.bouncycastle.**
-dontwarn org.openjsse.**

# Firebase & Google Play Services warnings
-dontwarn com.google.firebase.**
-dontwarn com.google.android.gms.**

# Jetpack Credential Manager & Google Identity (Google Sign-In in Release APKs)
-keep class androidx.credentials.** { *; }
-keep class com.google.android.libraries.identity.googleid.** { *; }
-dontwarn androidx.credentials.**
-dontwarn com.google.android.libraries.identity.googleid.**
-dontwarn org.jspecify.**
-dontwarn com.google.errorprone.**
-dontwarn javax.inject.**

# Kotlinx Coroutines
-dontwarn kotlinx.coroutines.**
