# Build the Spring Boot application with the repository's Java 21 toolchain.
FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /workspace

COPY pom.xml ./
RUN mvn -B -Dstyle.color=never dependency:go-offline

COPY src ./src
RUN mvn -B -Dstyle.color=never clean package

# Keep the runtime image small and independent of Maven.
FROM eclipse-temurin:21-jre
WORKDIR /app

COPY --from=build /workspace/target/medpath-backend-0.1.0-SNAPSHOT.jar /app/medpath-backend.jar

EXPOSE 10000
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70.0 -XX:+ExitOnOutOfMemoryError"

ENTRYPOINT ["java", "-jar", "/app/medpath-backend.jar"]
