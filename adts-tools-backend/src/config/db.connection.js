import mongoose from "mongoose";
import dotenv from "dotenv";

dotenv.config();

let isConnected = false;
export async function connectDB() {

    if (isConnected) {
        return;
    }

    try {
        await mongoose.connect(process.env.DATABASE_URL,
            {
                maxPoolSize: 10,
                serverSelectionTimeoutMS: 30000,
                socketTimeoutMS: 45000
            }
        );
        isConnected = true;
        console.log("MongoDB Connected");        
    } catch (error) {
        console.log("MongoDB connection error:", error);
    }
}