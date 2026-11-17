const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_123";
const BOB_UID = "bob_456";
const ADMIN_UID = "admin_789";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore();
  }
});

test("Unauthenticated user: cannot read favorites or write cloud_items, cannot run unfiltered cloud_items query", async () => {
  const now = new Date(Date.now() - 2000);
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("cloud_items").doc("match_pub_1").set({
      ownerId: ALICE_UID,
      itemType: "match",
      visibility: "public",
      title: "ARS vs MCI",
      payloadJson: "{\"id\":\"1\"}",
      createdAt: now,
      updatedAt: now,
    });
  });

  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).collection("favorites").get());
  await assertFails(unauthDb.collection("cloud_items").get());
  await assertFails(
    unauthDb.collection("cloud_items").doc("match_unauth").set({
      ownerId: ALICE_UID,
      itemType: "match",
      visibility: "public",
      title: "Unauthorized",
      payloadJson: "{}",
      createdAt: now,
      updatedAt: now,
    })
  );
  // Public filtered catalog query succeeds for viewer playback sync
  await assertSucceeds(
    unauthDb.collection("cloud_items").where("visibility", "==", "public").get()
  );
});

test("Authenticated user: cannot read or modify another user's favorite", async () => {
  const now = new Date(Date.now() - 2000);
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await context.firestore().collection("users").doc(BOB_UID).collection("favorites").doc("match_1").set({
      userId: BOB_UID,
      itemId: "1",
      itemType: "match",
      title: "ARS vs CHE",
      createdAt: now,
      updatedAt: now,
    });
  });

  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertFails(aliceDb.collection("users").doc(BOB_UID).collection("favorites").doc("match_1").get());
  await assertFails(aliceDb.collection("users").doc(BOB_UID).collection("favorites").get());
});

test("Authenticated user: can create, update, and query own favorites with Kotlin-mirrored payload", async () => {
  const created = new Date(Date.now() - 10000);
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("favorites").doc("match_1").set({
      userId: ALICE_UID,
      itemId: "1",
      itemType: "match",
      title: "ARS vs CHE",
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("favorites").doc("match_1").update({
      title: "ARS vs CHE LIVE",
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Reject immutable createdAt mutation
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("favorites").doc("match_1").update({
      createdAt: new Date(Date.now() - 500),
      updatedAt: new Date(Date.now() - 500),
    })
  );

  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("favorites").where("userId", "==", ALICE_UID).get()
  );
});

test("Shadow update, DocumentId injection, and future timestamp are rejected", async () => {
  const now = new Date(Date.now() - 2000);
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();

  // Ghost field rejected
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("favorites").doc("match_1").set({
      userId: ALICE_UID,
      itemId: "1",
      itemType: "match",
      title: "ARS vs CHE",
      isVerified: true,
      createdAt: now,
      updatedAt: now,
    })
  );

  // @DocumentId `id` field inside body rejected
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("favorites").doc("match_2").set({
      id: "match_2",
      userId: ALICE_UID,
      itemId: "2",
      itemType: "match",
      title: "LIV vs MCI",
      createdAt: now,
      updatedAt: now,
    })
  );

  // Future timestamp rejected
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("favorites").doc("match_3").set({
      userId: ALICE_UID,
      itemId: "3",
      itemType: "match",
      title: "Future Match",
      createdAt: new Date(Date.now() + 60000),
      updatedAt: new Date(Date.now() + 60000),
    })
  );
});

test("cloud_items: owner & verified admin updates succeed; unverified spoof and non-owner updates fail", async () => {
  const created = new Date(Date.now() - 10000);
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertSucceeds(
    aliceDb.collection("cloud_items").doc("match_101").set({
      ownerId: ALICE_UID,
      itemType: "match",
      visibility: "public",
      title: "RMA vs BAR",
      payloadJson: "{\"id\":\"101\"}",
      createdAt: created,
      updatedAt: created,
    })
  );

  await assertSucceeds(
    aliceDb.collection("cloud_items").where("visibility", "==", "public").get()
  );

  // Non-owner cannot overwrite or delete
  const bobDb = testEnv.authenticatedContext(BOB_UID).firestore();
  await assertFails(
    bobDb.collection("cloud_items").doc("match_101").update({
      title: "Hijacked",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  await assertFails(bobDb.collection("cloud_items").doc("match_101").delete());

  // Unverified email spoof of bootstrapped admin must fail
  const spoofAdminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "alaminmezo36@gmail.com",
    email_verified: false,
  }).firestore();
  await assertFails(
    spoofAdminDb.collection("cloud_items").doc("match_101").update({
      title: "Spoofed Admin Update",
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // Verified bootstrapped admin can update
  const verifiedAdminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "alaminmezo36@gmail.com",
    email_verified: true,
  }).firestore();
  await assertSucceeds(
    verifiedAdminDb.collection("cloud_items").doc("match_101").update({
      title: "RMA vs BAR HD",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
});
