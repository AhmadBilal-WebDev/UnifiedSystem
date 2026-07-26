import dotenv from "dotenv";
dotenv.config();
import mongoose from "mongoose";

await mongoose.connect(process.env.MONGO_URI);
const db = mongoose.connection.db;
const orders = await db
  .collection("orders")
  .find({ userId: { $ne: null }, source: "website" })
  .sort({ createdAt: -1 })
  .limit(50)
  .toArray();

let fixed = 0;
for (const o of orders) {
  const user = await db
    .collection("customers")
    .findOne({ _id: o.userId }, { projection: { name: 1, phone: 1 } });
  if (!user?.name) continue;

  let phone = String(user.phone || "").replace(/\D/g, "");
  if (phone.startsWith("92") && phone.length >= 12) phone = `0${phone.slice(2)}`;
  if (phone.length === 10 && phone.startsWith("3")) phone = `0${phone}`;

  if (o.customerName !== user.name || (phone && o.customerPhone !== phone)) {
    await db.collection("orders").updateOne(
      { _id: o._id },
      { $set: { customerName: user.name, customerPhone: phone || o.customerPhone } },
    );
    fixed += 1;
    console.log(
      `fixed ${o._id}: ${o.customerName} -> ${user.name} | ${o.customerPhone} -> ${phone}`,
    );
  }
}

console.log("fixedCount", fixed);
await mongoose.disconnect();
