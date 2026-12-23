import mongoose from "mongoose";
import { env } from "../src/config/env.js";

const collectionsToDrop = [
  "attendances",
  "automationsettings",
  "auditlogs",
  "leads",
  "memberships",
  "membershipplans",
  "payments",
  "plans",
  "subscriptions",
  "users",
];

if (!process.argv.includes("--confirm")) {
  throw new Error("Pass --confirm to permanently drop retired feature collections.");
}

await mongoose.connect(env.mongoUri);
try {
  const database = mongoose.connection.db;
  const existingCollections = new Set(
    (await database.listCollections({}, { nameOnly: true }).toArray()).map(({ name }) => name),
  );
  const collections = collectionsToDrop.filter((name) => existingCollections.has(name));
  console.info(`Dropping ${collections.length} retired feature collection(s) from "${database.databaseName}".`);
  for (const name of collections) {
    await database.dropCollection(name);
    console.info(`Dropped ${name}.`);
  }
  if (existingCollections.has("tenants")) {
    const tenantCleanup = await database.collection("tenants").updateMany(
      {},
      {
        $unset: {
          "business.gymType": "",
          "business.branchCountTarget": "",
          "business.expectedMemberCount": "",
        },
      },
    );
    console.info(`Removed retired gym fields from ${tenantCleanup.modifiedCount} tenant(s).`);
  }
} finally {
  await mongoose.disconnect();
}
