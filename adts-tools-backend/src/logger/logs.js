// utils/logger.js
import winston from 'winston'
import DailyRotateFile from 'winston-daily-rotate-file'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from "url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
class Logger {
  static _instance;

  constructor() {
    if (Logger._instance) return Logger._instance;

    // Create logs folder if not exists
    const logDir = path.join(__dirname, '../../logs');
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    this.logger = this.getWinstonLogger(logDir);
    Logger._instance = this;
  }

  getWinstonLogger(logDir) {
    const isProduction = process.env.NODE_ENV === 'production';

    // Common log format for files (JSON in production, custom string in development)
    const logFormat = isProduction
      ? winston.format.json()
      : winston.format.printf(
        ({ level, message, timestamp, service, origin = '', ...meta }) =>
          `${timestamp} [${service}]${origin ? `[${origin}]` : ''} ${level}: ${message}${Object.keys(meta).length ? ` ${JSON.stringify(meta, null, 2)}` : ''
          }`
      );

    // Console format (includes timestamp for consistency)
    const consoleFormat = winston.format.printf(
      ({ level, message, timestamp, service, origin = '', ...meta }) =>
        `\x1b[36m${timestamp} [${service}]\x1b[0m${origin ? `\x1b[33m[${origin}]\x1b[0m` : ''} ${level}: ${message}${Object.keys(meta).length ? ` ${JSON.stringify(meta, null, 2)}` : ''
        }`
    );

    const logger = winston.createLogger({
      level: isProduction ? 'info' : 'debug', // Debug in dev, info in prod
      defaultMeta: { service: 'backend' },
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.errors({ stack: true }),
        logFormat
      ),
      transports: [
        // Console transport for development and debugging
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            consoleFormat
          ),
          level: isProduction ? 'info' : 'debug',
        }),
        // Daily rotating file for info and warn with size limit
        new DailyRotateFile({
          dirname: logDir,
          filename: 'application-%DATE%.log',
          datePattern: 'YYYY-MM-DD',
          zippedArchive: true, // Enable compression
          maxSize: '10m', // Split files when they exceed 20MB
          maxFiles: '15d', // Retain for 15 days
          level: 'warn', // Only info and warn
        }),
        // Separate error file (no size limit to ensure all errors are captured)
        new winston.transports.File({
          filename: path.join(logDir, 'error.log'),
          level: 'error',
        }),
      ],
      exceptionHandlers: [
        new winston.transports.File({
          filename: path.join(logDir, 'exceptions.log'),
        }),
        // Console for exceptions in development
        ...(isProduction
          ? []
          : [
            new winston.transports.Console({
              format: winston.format.combine(
                winston.format.colorize(),
                consoleFormat
              ),
            }),
          ]),
      ],
    });

    // Helper for formatting arguments
    function formatArgs(args) {
      return args
        .map((arg) => {
          if (arg instanceof Error) return arg.stack;
          if (typeof arg === 'object') return JSON.stringify(arg, null, 2);
          return arg;
        })
        .join(' ');
    }

    // Avoid overriding console globally; kept for compatibility but discourage use
    console.log = (...args) => logger.info(formatArgs(args));
    console.error = (...args) => logger.error(formatArgs(args));
    console.warn = (...args) => logger.warn(formatArgs(args));
    console.info = (...args) => logger.info(formatArgs(args));

    return logger;
  }
}

/**
 * Singleton logger initializer
 * @returns {winston.Logger}
 */
export function setLogger() {
  return new Logger().logger;
}
