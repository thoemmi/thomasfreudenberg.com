FROM mcr.microsoft.com/devcontainers/ruby:4.1.7-3.4-bookworm@sha256:3ca4423a30082d61e5021b8b3cc16c1351074a6430310d398c98583425a510ff

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

ARG BUNDLER_VERSION=4.0.18

USER root

RUN ruby -e 'abort "Unexpected Ruby version" unless RUBY_VERSION == "3.4.13"' \
    && gem install bundler --version "${BUNDLER_VERSION}" --no-document

ARG PULUMI_VERSION=3.277.0
ARG PULUMI_SHA256_AMD64=1e38f0fb69a14a326cf3acfaf975770e8de5d0771042f26292f0013d237b8393
ARG PULUMI_SHA256_ARM64=b9c2708bd13ffdcba79f555a0532893a9b5a44efca8e225d171b8f7b605b16ce

RUN case "$(dpkg --print-architecture)" in \
        amd64) pulumi_arch=x64; pulumi_sha256="${PULUMI_SHA256_AMD64}" ;; \
        arm64) pulumi_arch=arm64; pulumi_sha256="${PULUMI_SHA256_ARM64}" ;; \
        *) echo "Unsupported Pulumi architecture: $(dpkg --print-architecture)" >&2; exit 1 ;; \
    esac \
    && pulumi_archive="pulumi-v${PULUMI_VERSION}-linux-${pulumi_arch}.tar.gz" \
    && curl --fail --location --silent --show-error \
        "https://github.com/pulumi/pulumi/releases/download/v${PULUMI_VERSION}/${pulumi_archive}" \
        --output "/tmp/${pulumi_archive}" \
    && echo "${pulumi_sha256}  /tmp/${pulumi_archive}" | sha256sum --check --strict \
    && tar --extract --gzip --file "/tmp/${pulumi_archive}" --directory /usr/local/bin --strip-components=1 \
    && rm --force "/tmp/${pulumi_archive}"
