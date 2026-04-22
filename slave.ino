#include <WiFi.h>
#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>
#include <DHT.h>

// ===== WiFi =====
const char* ssid = "123a";
const char* password = "1234567890";
const char* apiKey = "KUKXSKCDD1WM0D5R";

WiFiClient client;
const char* server = "api.thingspeak.com";

// ===== Pins =====
#define DHTPIN 27
#define DHTTYPE DHT11

#define LED_PIN 26
#define BUZZER_PIN 12

Adafruit_MPU6050 mpu;
DHT dht(DHTPIN, DHTTYPE);

// ===== Thresholds =====
float TEMP_THRESHOLD = 35.0;
float MOTION_THRESHOLD = 15.0;

// ===== Timer =====
unsigned long lastUpload = 0;

void setup() {
  Serial.begin(115200);

  pinMode(LED_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  dht.begin();
  Wire.begin(21, 22);

  if (!mpu.begin()) {
    Serial.println("MPU6050 not found!");
    while (1);
  }

  // ===== WiFi =====
  WiFi.begin(ssid, password);
  Serial.print("Connecting");

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println("\nWiFi Connected!");
}

void loop() {

  // ===== Read Sensors =====
  float temp = dht.readTemperature();

  sensors_event_t a, g, t;
  mpu.getEvent(&a, &g, &t);

  float vibration = sqrt(
    a.acceleration.x * a.acceleration.x +
    a.acceleration.y * a.acceleration.y +
    a.acceleration.z * a.acceleration.z
  );

  // ===== Logic =====
  bool overheat = temp > TEMP_THRESHOLD;
  bool motion = vibration > MOTION_THRESHOLD;

  if (overheat || motion) {
    digitalWrite(LED_PIN, HIGH);
    digitalWrite(BUZZER_PIN, HIGH);
  } else {
    digitalWrite(LED_PIN, LOW);
    digitalWrite(BUZZER_PIN, LOW);
  }

  // ===== Serial Debug =====
  Serial.print("Temp: "); Serial.print(temp);
  Serial.print(" | Vib: "); Serial.print(vibration);
  Serial.print(" | Overheat: "); Serial.print(overheat);
  Serial.print(" | Motion: "); Serial.println(motion);

  // ===== ThingSpeak Upload =====
  if (millis() - lastUpload > 15000) {

    if (client.connect(server, 80)) {

      String url = "/update?api_key=" + String(apiKey) +
                   "&field1=" + String(temp) +
                   "&field2=" + String(vibration) +
                   "&field3=" + String(overheat) +
                   "&field4=" + String(motion);

      client.print(String("GET ") + url + " HTTP/1.1\r\n" +
                   "Host: " + server + "\r\n" +
                   "Connection: close\r\n\r\n");

      Serial.println("Uploaded to ThingSpeak ✅");
    } else {
      Serial.println("Upload failed ❌");
    }

    lastUpload = millis();
  }

  delay(1000);
}