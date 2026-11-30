SELECT 'CREATE DATABASE nyx_test'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'nyx_test')\gexec
