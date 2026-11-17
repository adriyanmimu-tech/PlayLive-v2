package com.example.ui.auth

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.NoCredentialException
import com.example.ui.theme.CyanAccent
import com.example.ui.theme.LiveGreen
import com.example.ui.theme.MirrorGlassBorder
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.auth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.tasks.await

private const val TAG = "GoogleSignInHelper"

internal fun isFirebaseReady(context: Context): Boolean {
    return try {
        if (FirebaseApp.getApps(context).isEmpty()) {
            FirebaseApp.initializeApp(context)
        }
        FirebaseApp.getApps(context).isNotEmpty()
    } catch (_: Throwable) {
        false
    }
}

internal fun FirebaseAuth.authStateFlow(): Flow<FirebaseUser?> = callbackFlow {
    val listener = FirebaseAuth.AuthStateListener { auth ->
        trySend(auth.currentUser)
    }
    addAuthStateListener(listener)
    awaitClose { removeAuthStateListener(listener) }
}

@SuppressLint("DiscouragedApi")
private fun resolveDefaultWebClientId(context: Context): String {
    val resId = context.resources.getIdentifier("default_web_client_id", "string", context.packageName)
    if (resId == 0) return ""
    return runCatching { context.getString(resId).trim() }.getOrDefault("")
}

/**
 * Interactive Google Sign-In via Jetpack Credential Manager (GetSignInWithGoogleOption).
 */
internal suspend fun signInWithGoogleInteractive(context: Context): Result<FirebaseUser> {
    if (!isFirebaseReady(context)) {
        return Result.failure(IllegalStateException("Firebase is not initialized yet."))
    }
    return try {
        val webClientId = resolveDefaultWebClientId(context)
        if (webClientId.isBlank()) {
            return Result.failure(IllegalStateException("Missing default_web_client_id in google-services.json."))
        }
        val credentialManager = CredentialManager.create(context)
        val googleSignInOption = GetSignInWithGoogleOption.Builder(webClientId)
            .build()
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleSignInOption)
            .build()

        val result = credentialManager.getCredential(
            request = request,
            context = context
        )
        val credential = result.credential
        if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            val googleIdCredential = GoogleIdTokenCredential.createFrom(credential.data)
            val firebaseCredential = GoogleAuthProvider.getCredential(googleIdCredential.idToken, null)
            val authResult = Firebase.auth.signInWithCredential(firebaseCredential).await()
            val signedInUser = authResult.user
                ?: return Result.failure(IllegalStateException("Google sign-in returned empty Firebase user."))
            Result.success(signedInUser)
        } else {
            Result.failure(IllegalStateException("Unsupported credential type returned."))
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: GetCredentialCancellationException) {
        Log.w(TAG, "Google sign-in cancelled by user or play services config mismatch", e)
        Result.failure(IllegalStateException("Sign-in cancelled. Please select a Google account to continue."))
    } catch (e: NoCredentialException) {
        Log.w(TAG, "No Google credentials found on device", e)
        Result.failure(IllegalStateException("No Google account available on this device."))
    } catch (e: Exception) {
        Log.e(TAG, "Google sign-in failed", e)
        Result.failure(e)
    }
}

/**
 * Silent Google Sign-In attempt for previously authorized accounts using GetGoogleIdOption.
 */
internal suspend fun trySilentGoogleSignIn(context: Context) {
    if (!isFirebaseReady(context)) return
    if (runCatching { Firebase.auth.currentUser }.getOrNull() != null) return
    try {
        val webClientId = resolveDefaultWebClientId(context)
        if (webClientId.isBlank()) return
        val credentialManager = CredentialManager.create(context)
        val googleIdOption = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(true)
            .setServerClientId(webClientId)
            .setAutoSelectEnabled(true)
            .build()
        val request = GetCredentialRequest.Builder()
            .addCredentialOption(googleIdOption)
            .build()
        val result = credentialManager.getCredential(request = request, context = context)
        val credential = result.credential
        if (credential is CustomCredential &&
            credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            val googleIdCredential = GoogleIdTokenCredential.createFrom(credential.data)
            val firebaseCredential = GoogleAuthProvider.getCredential(googleIdCredential.idToken, null)
            Firebase.auth.signInWithCredential(firebaseCredential).await()
        }
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        // Silent sign-in is best-effort only; ignore when user hasn't linked an account yet.
    }
}

@Composable
fun GoogleCloudSyncBanner(
    currentUser: FirebaseUser?,
    isAuthLoading: Boolean,
    authErrorMessage: String?,
    onSignInClick: () -> Unit,
    onSignOutClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(top = 8.dp, bottom = 6.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        Color.White.copy(alpha = 0.09f),
                        Color.White.copy(alpha = 0.04f)
                    )
                )
            )
            .border(
                width = 0.9.dp,
                color = if (currentUser != null) LiveGreen.copy(alpha = 0.45f) else MirrorGlassBorder,
                shape = RoundedCornerShape(16.dp)
            )
            .padding(horizontal = 12.dp, vertical = 10.dp)
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f)
                ) {
                    Box(
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape)
                            .background(
                                if (currentUser != null) LiveGreen.copy(alpha = 0.16f)
                                else CyanAccent.copy(alpha = 0.14f)
                            ),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            imageVector = if (currentUser != null) Icons.Default.CheckCircle else Icons.Default.AccountCircle,
                            contentDescription = if (currentUser != null) "Cloud Synced" else "Google Sign-In",
                            tint = if (currentUser != null) LiveGreen else CyanAccent,
                            modifier = Modifier.size(20.dp)
                        )
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Column {
                        Text(
                            text = if (currentUser != null) {
                                currentUser.displayName?.takeIf { it.isNotBlank() } ?: "Google Account Connected"
                            } else {
                                "Sync Favourites Across Devices"
                            },
                            color = TextPrimary,
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.5.sp
                        )
                        Text(
                            text = if (currentUser != null) {
                                currentUser.email ?: "Firebase Cloud Backup Active"
                            } else {
                                "Sign in with Google to back up your pinned matches & channels"
                            },
                            color = TextSecondary,
                            fontSize = 10.5.sp
                        )
                    }
                }

                Spacer(modifier = Modifier.width(8.dp))

                if (currentUser != null) {
                    OutlinedButton(
                        onClick = onSignOutClick,
                        enabled = !isAuthLoading,
                        modifier = Modifier
                            .heightIn(min = 36.dp)
                            .testTag("google_sign_out_button"),
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                    ) {
                        Text("Sign Out", fontSize = 11.sp, color = TextPrimary, fontWeight = FontWeight.Bold)
                    }
                } else {
                    Button(
                        onClick = onSignInClick,
                        enabled = !isAuthLoading,
                        modifier = Modifier
                            .heightIn(min = 36.dp)
                            .testTag("google_sign_in_button"),
                        colors = ButtonDefaults.buttonColors(containerColor = CyanAccent, contentColor = Color.Black),
                        shape = RoundedCornerShape(10.dp),
                        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                    ) {
                        if (isAuthLoading) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(14.dp),
                                strokeWidth = 2.dp,
                                color = Color.Black
                            )
                        } else {
                            Text("Google Sign-In", fontSize = 11.sp, fontWeight = FontWeight.ExtraBold)
                        }
                    }
                }
            }

            if (!authErrorMessage.isNullOrBlank()) {
                Text(
                    text = authErrorMessage,
                    color = Color(0xFFFF6B81),
                    fontSize = 11.sp
                )
            }
        }
    }
}
