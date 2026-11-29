FROM mcr.microsoft.com/devcontainers/base:1-ubuntu-24.04

ENV LANG=C.UTF-8 \
    LC_ALL=C.UTF-8

ARG RUBY_VERSION=3.4.10
ARG RUBY_SHA256=ecee2d072a14f2d14347dd56dfd8fe5c3130abf5117bfaacbda0f4ef9cc429ec
ARG BUNDLER_VERSION=4.0.18

USER root

RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install --yes --no-install-recommends \
        build-essential \
        ca-certificates \
        curl \
        libffi-dev \
        libgdbm-dev \
        libgmp-dev \
        libreadline-dev \
        libssl-dev \
        libyaml-dev \
        zlib1g-dev \
    && curl --fail --location --silent --show-error \
        "https://cache.ruby-lang.org/pub/ruby/3.4/ruby-${RUBY_VERSION}.tar.gz" \
        --output /tmp/ruby.tar.gz \
    && echo "${RUBY_SHA256}  /tmp/ruby.tar.gz" | sha256sum --check --strict \
    && mkdir /tmp/ruby-source \
    && tar --extract --gzip --file /tmp/ruby.tar.gz --directory /tmp/ruby-source --strip-components=1 \
    && cd /tmp/ruby-source \
    && ./configure --disable-install-doc --disable-yjit --prefix=/usr/local \
    && make --jobs="$(nproc)" \
    && make install \
    && gem install bundler --version "${BUNDLER_VERSION}" --no-document \
    && rm --recursive --force /tmp/ruby-source /tmp/ruby.tar.gz /var/lib/apt/lists/*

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
